import {expect,test,type Locator,type Page,type Response} from '@playwright/test';
import {Buffer} from 'node:buffer';
import {createHash} from 'node:crypto';
import type {DailyCourseView,HoleSnapshot} from '@infini-golf/shared';
import solutions from '../../packages/content/src/solutions.json' with {type:'json'};

// Keep the protected-preview bypass cookie. Fixture publications and Daily runs
// belong only to this disposable preview identity, never the production site.
test.use({serviceWorkers:'block',trace:'off',extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
test.beforeEach(async({page,baseURL})=>{
 let preview=false;try{const url=new URL(baseURL||'');preview=url.protocol==='https:'&&/^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(url.hostname);}catch{}
 test.skip(!preview,'Hub acceptance uses only the isolated protected infinigolf preview.');
 await page.context().clearCookies({name:'cg_session'});
});

type ShareProbe={copies:string[];shares:ShareData[];rejectCopy:boolean;cancelNative:boolean};
type ProbeWindow=typeof window&{shareProbe:ShareProbe};
async function installSharingProbe(page:Page){
 await page.addInitScript(()=>{
  const state:ShareProbe={copies:[],shares:[],rejectCopy:false,cancelNative:false};(window as ProbeWindow).shareProbe=state;
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{state.copies.push(text);if(state.rejectCopy)throw new DOMException('Clipboard denied for acceptance','NotAllowedError');}}});
  Object.defineProperty(navigator,'share',{configurable:true,value:async(data:ShareData)=>{state.shares.push(data);if(state.cancelNative)throw new DOMException('Share sheet cancelled','AbortError');}});
  Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
 });
}
async function home(page:Page){await page.goto('/');await expect(page.getByRole('heading',{name:'Your next little adventure.',exact:true})).toBeVisible();await expect(page.getByLabel('Search holes',{exact:true})).toBeVisible();}
async function ready(page:Page){await expect(page.getByRole('img',{name:/Miniature golf course/})).toBeVisible();await expect(page.locator('.scene-status')).toHaveCount(0);}
const courseCards=(page:Page)=>page.locator('.hole-card');
function discoverResponse(page:Page,predicate:(params:URLSearchParams)=>boolean){return page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname==='/api/discover'&&predicate(url.searchParams);});}
async function greens(response:Promise<Response>){const received=await response;expect(received.ok()).toBe(true);return await received.json() as HoleSnapshot[];}
async function shareDialog(page:Page,title='Share this course'){const dialog=page.getByRole('dialog',{name:title,exact:true});await expect(dialog).toBeVisible();await expect(dialog.getByLabel('Course link',{exact:true})).toHaveValue(/^https:\/\//);return dialog;}
async function close(dialog:Locator){await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(dialog).toHaveCount(0);}
async function openStageShare(page:Page){await page.locator('.stage-actions').getByRole('button',{name:/^Share (hole|course)$/}).click();return shareDialog(page);}
async function fitsPhone(page:Page,dialog?:Locator){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);if(dialog)expect(await dialog.evaluate(element=>{const rect=element.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth;})).toBe(true);}
async function assertPublicLink(page:Page,dialog:Locator,expected:{kind:'hole'|'course';id:string;version:number}){
 const value=await dialog.getByLabel('Course link',{exact:true}).inputValue(),url=new URL(value);expect(url.pathname).toMatch(/^\/[A-HJ-NP-Z2-9]{7}$/);expect(url.search).toBe('');expect(url.hash).toBe('');
 const resolved=await page.request.get('/api/links/resolve/'+url.pathname.slice(1));expect(resolved.ok()).toBe(true);expect(await resolved.json()).toEqual(expected);return value;
}

test('desktop and 360px hub filters, searches and pages real courses without loading the game renderer',async({page},info)=>{
 const loaded:string[]=[];page.on('request',request=>loaded.push(request.url()));const first=discoverResponse(page,query=>query.get('limit')==='12'&&query.get('offset')==='0');await home(page);const initial=await greens(first);expect(initial).toHaveLength(12);await expect(courseCards(page)).toHaveCount(12);
 await expect(page.getByRole('button',{name:'Play now',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Browse courses',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Create a course',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'The Daily Course',exact:true})).toBeVisible();
 await info.attach('hub-desktop-first-view',{body:await page.screenshot(),contentType:'image/png'});
 const more=discoverResponse(page,query=>query.get('offset')==='12');await page.getByRole('button',{name:'Show more courses',exact:true}).click();const next=await greens(more);await expect(courseCards(page)).toHaveCount(initial.length+next.length);expect(new Set([...initial,...next].map(hole=>hole.id)).size).toBe(initial.length+next.length);
 await page.getByRole('button',{name:'Browse courses',exact:true}).click();
 const filtered=discoverResponse(page,query=>query.get('pack')==='green-room'&&query.get('offset')==='0');await page.getByRole('combobox',{name:'Course collection',exact:true}).selectOption('green-room');const garden=await greens(filtered);expect(garden.length).toBeGreaterThan(0);expect(garden.length).toBeLessThanOrEqual(12);expect(garden.every(hole=>hole.packId==='green-room')).toBe(true);await expect(courseCards(page)).toHaveCount(garden.length);
 const search=page.getByLabel('Search holes',{exact:true}),matching=discoverResponse(page,query=>query.get('q')==='Hello, Cup');await search.fill('Hello, Cup');expect((await greens(matching)).map(hole=>hole.id)).toEqual(['hello-cup']);await expect(courseCards(page)).toHaveCount(1);await expect(courseCards(page).first()).toContainText('Hello, Cup');
 const missing='No such green '+crypto.randomUUID().slice(0,8),empty=discoverResponse(page,query=>query.get('q')===missing);await search.fill(missing);expect(await greens(empty)).toEqual([]);await expect(courseCards(page)).toHaveCount(0);await expect(page.getByRole('button',{name:'Clear filters',exact:true})).toBeVisible();
 const reset=discoverResponse(page,query=>!query.get('q')&&!query.get('pack')&&query.get('offset')==='0');await page.getByRole('button',{name:'Clear filters',exact:true}).click();await greens(reset);await expect(search).toHaveValue('');await expect(courseCards(page)).toHaveCount(12);
 const community=discoverResponse(page,query=>query.get('pack')==='community');await page.getByRole('button',{name:'Community',exact:true}).click();expect((await greens(community)).every(hole=>hole.creatorId!=='studio')).toBe(true);
 const ranked=discoverResponse(page,query=>query.get('pack')==='community'&&query.get('sort')==='top-rated');await page.getByRole('button',{name:'Top rated creators',exact:true}).click();await greens(ranked);
 const all=discoverResponse(page,query=>!query.get('pack'));await page.getByRole('button',{name:'All courses',exact:true}).click();await greens(all);const publicCard=discoverResponse(page,query=>query.get('q')==='Hello, Cup');await search.fill('Hello, Cup');await greens(publicCard);await page.getByRole('button',{name:'Share Hello, Cup',exact:true}).click();const cardShare=await shareDialog(page);await assertPublicLink(page,cardShare,{kind:'hole',id:'hello-cup',version:2});await close(cardShare);
 const restored=discoverResponse(page,query=>!query.get('q')&&!query.get('pack')&&query.get('offset')==='0');await search.fill('');await greens(restored);await expect(courseCards(page)).toHaveCount(12);
 await page.setViewportSize({width:360,height:800});await fitsPhone(page);await expect(page.getByRole('button',{name:'Share infini.golf',exact:true})).toBeVisible();expect((await courseCards(page).first().boundingBox())!.width).toBeGreaterThan(280);await page.evaluate(()=>window.scrollTo(0,0));await info.attach('hub-mobile-360',{body:await page.screenshot(),contentType:'image/png'});
 expect(loaded.some(url=>/CourseScene-[\w-]+\.js/.test(url))).toBe(false);await expect(page.locator('canvas')).toHaveCount(0);
});

test('a failed catalogue request has an inline retry that restores courses and clears the error',async({page})=>{
 let unavailable=true;
 await page.route('**/api/discover?*',async route=>{const query=new URL(route.request().url()).searchParams;if(unavailable&&query.get('limit')==='12'){await route.fulfill({status:503,json:{error:'Preview catalogue is temporarily unavailable.'}});return;}await route.continue();});
 await home(page);await expect(page.getByRole('alert')).toContainText('Preview catalogue is temporarily unavailable.');await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible();
 unavailable=false;const recovered=discoverResponse(page,query=>query.get('limit')==='12');await page.getByRole('button',{name:'Try again',exact:true}).click();await greens(recovered);await expect(courseCards(page)).toHaveCount(12);await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.getByRole('button',{name:'Try again',exact:true})).toHaveCount(0);
});

test('course and home sharing preserve canonical exact versions, copy messages, and handle native cancellation and blocked clipboard at 360px',async({page},info)=>{
 test.setTimeout(90000);await installSharingProbe(page);
 for(const version of [1,2]){
  const expectedResponse=await page.request.get('/api/holes/hello-cup/share?v='+version);expect(expectedResponse.ok()).toBe(true);const expected=await expectedResponse.json();
  await page.goto('/h/hello-cup?v='+version);await ready(page);const dialog=await openStageShare(page),value=await assertPublicLink(page,dialog,{kind:'hole',id:'hello-cup',version});expect(value).toBe(expected.url);
  const previewSummary=dialog.locator('summary').filter({hasText:'Preview your message'}),messageField=dialog.getByLabel('Share message',{exact:true}),closeButton=dialog.getByRole('button',{name:'Close',exact:true});
  await expect(messageField).toBeHidden();await previewSummary.focus();await page.keyboard.press('Tab');await expect(closeButton).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(previewSummary).toBeFocused();
  await page.keyboard.press('Enter');await expect(messageField).toBeVisible();await page.keyboard.press('Tab');await expect(messageField).toBeFocused();await page.keyboard.press('Tab');await expect(closeButton).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(messageField).toBeFocused();
  await dialog.getByRole('button',{name:'Copy link',exact:true}).click();await expect.poll(()=>page.evaluate(()=>(window as ProbeWindow).shareProbe.copies.at(-1))).toBe(value);await expect(dialog.getByRole('status')).toContainText(/copied/i);
  const message=await messageField.inputValue();expect(message).toContain('Hello, Cup');expect(message).toContain(value);
  await dialog.getByRole('button',{name:'Copy message',exact:true}).click();await expect.poll(()=>page.evaluate(()=>(window as ProbeWindow).shareProbe.copies.at(-1))).toBe(message);
  await dialog.getByRole('button',{name:'Share…',exact:true}).click();await expect.poll(()=>page.evaluate(()=>(window as ProbeWindow).shareProbe.shares.length)).toBe(1);expect(await page.evaluate(()=>(window as ProbeWindow).shareProbe.shares[0].url)).toBe(value);
  await page.evaluate(()=>{(window as ProbeWindow).shareProbe.cancelNative=true;});const copies=await page.evaluate(()=>(window as ProbeWindow).shareProbe.copies.length),notice=await dialog.getByRole('status').innerText();await dialog.getByRole('button',{name:'Share…',exact:true}).click();await expect.poll(()=>page.evaluate(()=>(window as ProbeWindow).shareProbe.shares.length)).toBe(2);await expect(dialog.getByRole('alert')).toHaveCount(0);await expect(dialog.getByRole('status')).toHaveText(notice);expect(await page.evaluate(()=>(window as ProbeWindow).shareProbe.copies.length)).toBe(copies);
  if(version===2){
   // This fetch and download are real. Only native sharing and clipboard are
   // probed; no image response or browser download implementation is replaced.
   const imageRequest=page.waitForRequest(request=>{const url=new URL(request.url());return request.resourceType()==='fetch'&&url.pathname==='/share-images/holes/hello-cup.png'&&url.searchParams.get('v')==='2';}),downloaded=page.waitForEvent('download');
   await dialog.getByRole('button',{name:'Save image',exact:true}).click();const request=await imageRequest,response=await request.response();expect(response).not.toBeNull();expect(response!.ok()).toBe(true);expect(response!.headers()['content-type']).toContain('image/png');
   const download=await downloaded;expect(download.suggestedFilename()).toBe('infini-golf-'+expected.code+'.png');expect(await download.failure()).toBeNull();const stream=await download.createReadStream();expect(stream).not.toBeNull();const chunks:Buffer[]=[];for await(const chunk of stream!)chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));const png=Buffer.concat(chunks);
   await response!.finished();const responsePNG=await response!.body(),sha256=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex'),diagnostic={resourceType:request.resourceType(),status:response!.status(),etag:response!.headers().etag,downloadBytes:png.length,responseBytes:responsePNG.length,downloadSHA256:sha256(png),responseSHA256:sha256(responsePNG)};
   await info.attach('share-image-byte-identity',{body:JSON.stringify(diagnostic,null,2),contentType:'application/json'});await info.attach('downloaded-course-share-image',{body:png,contentType:'image/png'});
   expect(png.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));expect(png.readUInt32BE(16)).toBe(1200);expect(png.readUInt32BE(20)).toBe(630);expect(diagnostic.etag).toBe('"'+diagnostic.downloadSHA256+'"');// Chromium can omit the body of a cached image response from its debugging protocol.
   // Its ETag still binds the downloaded bytes; independently reread the real endpoint too.
   const checked=await page.request.get(request.url(),{headers:{'cache-control':'no-cache'}});expect(checked.ok()).toBe(true);expect(png.equals(await checked.body())).toBe(true);if(responsePNG.length)expect(png.equals(responsePNG),JSON.stringify(diagnostic)).toBe(true);await expect(dialog.getByRole('status')).toContainText('Share image saved.');
  }
  await page.setViewportSize({width:360,height:800});await page.evaluate(()=>{(window as ProbeWindow).shareProbe.rejectCopy=true;});await dialog.getByRole('button',{name:'Copy link',exact:true}).click();await expect(dialog.getByRole('status')).toContainText(/select|manually|copy/i);const link=dialog.getByLabel('Course link',{exact:true});await expect(link).toHaveValue(value);await expect(link).toHaveAttribute('readonly','');await link.focus();await page.keyboard.press('ControlOrMeta+A');expect(await link.evaluate(element=>{const input=element as HTMLInputElement;return input.selectionEnd!-input.selectionStart!;})).toBe(value.length);await fitsPhone(page,dialog);
  if(version===2)await info.attach('share-mobile-selectable-link',{body:await page.screenshot(),contentType:'image/png'});await close(dialog);
 }
 await home(page);await page.getByRole('button',{name:'Share infini.golf',exact:true}).click();const homeShare=await shareDialog(page,'Share infini.golf');const siteURL=new URL(await homeShare.getByLabel('Course link',{exact:true}).inputValue());expect(siteURL.pathname).toBe('/');expect(siteURL.search).toBe('');expect(siteURL.hash).toBe('');await fitsPhone(page,homeShare);
});

test('sharing a running collection or Daily uses the public target, and private creator playtests have no public share action',async({page})=>{
 test.setTimeout(120000);await installSharingProbe(page);await home(page);expect((await page.request.post('/api/onboarding',{data:{skip:true}})).ok()).toBe(true);
 const templateResponse=await page.request.get('/api/holes/hello-cup?v=2');expect(templateResponse.ok()).toBe(true);const template=await templateResponse.json(),refs:{holeId:string;version:number}[]=[];
 // Real save, verified clear and immutable publication endpoints build this
 // disposable fixture. No currency, roles or ownership are injected.
 for(let index=0;index<2;index++){
  const saved=await page.request.post('/api/drafts',{data:{hole:{...template,title:'Share fixture '+crypto.randomUUID().slice(0,8)}}});expect(saved.ok()).toBe(true);const draft=await saved.json();
  const started=await page.request.post('/api/attempts/start',{data:{holeId:draft.id,version:draft.revision,draftId:draft.id}});expect(started.ok()).toBe(true);
  const verified=await page.request.post('/api/attempts/finish',{data:{ticketId:(await started.json()).ticketId,replay:solutions['hello-cup'],idempotencyKey:crypto.randomUUID()}});expect(verified.ok()).toBe(true);expect((await verified.json()).completed).toBe(true);
  const published=await page.request.post('/api/drafts/'+draft.id+'/publish',{data:{revision:draft.revision}});expect(published.ok()).toBe(true);const hole=(await published.json()).hole;refs.push({holeId:hole.id,version:hole.version});
 }
 const created=await page.request.post('/api/courses',{data:{title:'Shared pair '+crypto.randomUUID().slice(0,8),holes:refs}});expect(created.ok()).toBe(true);const course=await created.json();
 await page.goto(course.sharePath);await expect(page.getByRole('heading',{name:course.title,exact:true})).toBeVisible();await page.locator('.collection-progress').getByRole('button',{name:/Share|Copy link/}).click();let dialog=await shareDialog(page);expect(await assertPublicLink(page,dialog,{kind:'course',id:course.id,version:course.version})).toBe(course.url);await close(dialog);
 await page.getByRole('button',{name:'Play this course',exact:true}).click();await ready(page);await expect(page).toHaveURL(/#stage=1$/);dialog=await openStageShare(page);expect(await assertPublicLink(page,dialog,{kind:'course',id:course.id,version:course.version})).toBe(course.url);await close(dialog);
 await page.goto('/daily');const today=await(await page.request.get('/api/daily')).json() as DailyCourseView;await expect(page.getByRole('button',{name:'Start today’s course',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Start today’s course',exact:true}).click();await ready(page);const runId=new URL(page.url()).searchParams.get('run');expect(runId).toBeTruthy();dialog=await openStageShare(page);const dailyURL=new URL(await dialog.getByLabel('Course link',{exact:true}).inputValue());expect(dailyURL.pathname).toBe('/daily');expect([...dailyURL.searchParams.entries()]).toEqual([['date',today.date]]);expect(dailyURL.href).not.toContain(runId!);await close(dialog);
 await home(page);await page.getByRole('button',{name:'Create a course',exact:true}).click();await expect(page.getByRole('region',{name:'Course builder'})).toBeVisible();await page.getByLabel('Hole title',{exact:true}).fill('Private unpublished share check');await expect(page.getByRole('button',{name:'Test from tee',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Test from tee',exact:true}).click();await ready(page);await expect(page.locator('.play-heading')).toContainText('CREATOR PLAYTEST');await expect(page.locator('.stage-actions').getByRole('button',{name:/share/i})).toHaveCount(0);
});
