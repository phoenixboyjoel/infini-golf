import {expect,test,type Page,type Frame,type TestInfo} from '@playwright/test';
import {ARCHIVED_HOLES as HOLES} from '@infini-golf/content';

test.use({serviceWorkers:'allow',trace:'off',deviceScaleFactor:1,extraHTTPHeaders:{'x-vercel-skip-toolbar':'1'}});
const KEY='infini-golf-portal-practice-v1';
const ENTRY=process.env.PORTAL_QA_PATH||'/portal/';
const IDS=['hello-cup','bank-on-it','sand-wishes','rough-edges','waterline','cold-feet','second-opinion','express-lane','belt-and-suspenders','cross-breeze','spin-class','opening-time','shortcut-department','switch-sides','two-ways-home','timing-is-everything','the-long-way-round','box-of-tricks','uphill-garden','skybridge','windmill-way','loop-the-loop','catnap-meadows'];
type View=Page|Frame;
const scene=(p:View)=>p.getByTestId('course-scene');
const strokes=(p:View)=>p.locator('.portal-score > span').filter({hasText:/^Strokes/}).locator('strong');
const aim=(p:View)=>p.getByRole('button',{name:'Aim controls',exact:true});
test.beforeEach(async({page,baseURL})=>{
 const target=new URL(baseURL||'http://invalid');
 test.skip(!/^https:$/.test(target.protocol)||(!/^infinigolf-[a-z0-9-]+-joel-zacharys-projects\.vercel\.app$/.test(target.hostname)&&target.origin!==process.env.PORTAL_STANDALONE_ORIGIN),'Only the protected development preview or explicitly supplied standalone QA origin.');
 await page.addInitScript(key=>{if(!sessionStorage.getItem('portal-extra-initialized')){localStorage.removeItem(key);sessionStorage.setItem('portal-extra-initialized','1');}},KEY);
});
async function ready(p:View,title='Hello, Cup'){
 await expect(p.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(scene(p)).toHaveAttribute('data-ball-x',/^-?\d+(\.\d+)?$/);await expect(p.locator('.scene-status')).toHaveCount(0);await expect(aim(p)).toBeEnabled();
}
async function start(p:Page){await p.goto(ENTRY);await p.getByRole('button',{name:'Play now',exact:true}).click();await ready(p);}
async function putt(p:View,power=41.2,angle=-90,keyboard=false){await aim(p).click();await p.getByLabel('Angle (degrees)',{exact:true}).fill(String(angle));await p.getByLabel('Power (%)',{exact:true}).fill(String(power));if(keyboard)await p.getByLabel('Power (%)',{exact:true}).press('Enter');else await p.getByRole('button',{name:'Shoot',exact:true}).click();}
async function clear(p:View){await expect(p.getByRole('heading',{name:/^(Hole in one!|Nicely done\.)$/})).toBeVisible();}
async function choose(p:View,title:string){await p.getByRole('button',{name:'Greens',exact:true}).click();const dialog=p.getByRole('dialog',{name:'Choose a green'});await dialog.getByRole('button',{name:new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).click();await ready(p,title);}
async function save(p:View){return p.evaluate(key=>JSON.parse(localStorage.getItem(key)||'{}'),KEY);}
async function noSurfaces(p:View){await expect(p.locator('a,input[type=email],input[type=password]')).toHaveCount(0);await expect(p.getByRole('button',{name:/sign in|sign up|feedback|checkout|publish|share|buy|claim reward/i})).toHaveCount(0);await expect(p.locator('body')).not.toContainText(/\+\d+ (XP|coins)|verified score|cloud save/i);}
function ledger(page:Page){const entries:Array<{url:string;method:string;resource:string}>=[];page.on('request',request=>{const u=new URL(request.url());entries.push({url:u.origin+u.pathname,method:request.method(),resource:request.resourceType()});});return entries;}
async function isolation(p:Page,entries:ReturnType<typeof ledger>,info:TestInfo){const origin=new URL(p.url()).origin;expect(entries.filter(e=>/^https?:/.test(e.url)&&(new URL(e.url).origin!==origin||/\/api(?:\/|$)/.test(new URL(e.url).pathname)||e.method!=='GET'))).toEqual([]);expect(await p.evaluate(async()=>navigator.serviceWorker?(await navigator.serviceWorker.getRegistrations()).length:0)).toBe(0);await noSurfaces(p);await info.attach('sanitized-boundary-requests',{body:JSON.stringify(entries,null,2),contentType:'application/json'});}
async function ball(p:View){const s=scene(p),box=await s.boundingBox();expect(box).toBeTruthy();const data=await s.evaluate(el=>({x:Number((el as HTMLElement).dataset.ballX),y:Number((el as HTMLElement).dataset.ballY)}));return {x:box!.x+data.x,y:box!.y+data.y,full:Math.min(112,Math.max(72,Math.min(box!.width,box!.height)*.224))};}
async function drag(page:Page,p:View,x:number,y:number,touch=false){const b=await ball(p),length=Math.hypot(x,y),distance=6+b.full*length/1000,end={x:b.x-x/length*distance,y:b.y-y/length*distance};if(touch){const cdp=await page.context().newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x,y:b.y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...end,id:1}]});await expect(p.getByRole('meter',{name:'Shot power'})).toHaveAttribute('data-active','true');await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}else{await page.mouse.move(b.x,b.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:8});await expect(p.getByRole('meter',{name:'Shot power'})).toHaveAttribute('data-active','true');await page.mouse.up();}}

test('all 23 allowlisted greens and hostile route/storage values stay inside the standalone boundary',async({page},info)=>{
 test.setTimeout(180000);const entries=ledger(page);
 const holes=IDS.map(id=>HOLES.find(h=>h.id===id)!);expect(holes).toHaveLength(23);for(const hole of holes){expect(hole).toBeTruthy();expect(hole.creatorId).toBe('studio');expect(hole.campaignId).toBeUndefined();expect(hole.objects.some(p=>p.styleId?.startsWith('asset-'))).toBe(false);}
 // Unlock fixtures exercise the complete local-only selector boundary, not
 // progression. Separate tests below earn their scores through actual shots.
 await page.addInitScript(({key,holes})=>{localStorage.setItem(key,JSON.stringify({version:1,selected:'untrusted-player-hole',scores:{...Object.fromEntries(holes.map(h=>[h.id,{version:h.version,best:1}])),'untrusted-player-hole':{version:1,best:1},'cap-hop':{version:2,best:1}}}));},{key:KEY,holes:holes.map(h=>({id:h.id,version:h.version}))});
 await page.goto(ENTRY+'?hole=cap-hop&style=asset-untrusted&route=/admin/feedback#/create');await page.getByRole('button',{name:'Continue playing',exact:true}).click();
 for(const hole of holes){await choose(page,hole.title);await noSurfaces(page);}
 const stored=await save(page);expect(Object.keys(stored.scores).sort()).toEqual([...IDS].sort());expect(IDS).toContain(stored.selected);
 await page.getByRole('button',{name:'Greens',exact:true}).click();await expect(page.locator('.portal-course-list > button')).toHaveCount(23);await noSurfaces(page);await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'How to play',exact:true}).click();await noSurfaces(page);await page.getByRole('button',{name:'Back to the green',exact:true}).click();await isolation(page,entries,info);
});

test('twelve actual short putts produce DNF without an unlock; a clear and replay preserve one local best',async({page},info)=>{
 test.setTimeout(120000);const entries=ledger(page);await start(page);
 for(let i=1;i<=12;i++){await putt(page,2,0,i===1);await expect(strokes(page)).toHaveText(String(i));if(i<12)await expect(aim(page)).toBeEnabled();}
 await expect(page.getByRole('heading',{name:'Try that line again.',exact:true})).toBeVisible();expect((await save(page)).scores).toEqual({});await noSurfaces(page);
 await page.getByRole('button',{name:'Choose a green',exact:true}).click();await expect(page.getByRole('button',{name:/Bank on It/})).toBeDisabled();await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Try again',exact:true}).click();await ready(page);await expect(strokes(page)).toHaveText('0');await putt(page,41.2,-90,true);await clear(page);
 expect((await save(page)).scores).toEqual({'hello-cup':{version:2,best:1}});
 await choose(page,'Hello, Cup');await putt(page);await clear(page);expect((await save(page)).scores).toEqual({'hello-cup':{version:2,best:1}});await expect(page.locator('.portal-result')).toContainText('1 / 23 greens complete');await isolation(page,entries,info);
});

test('visibility pause cancels an active aim and freezes a rolling ball until explicit resume',async({page},info)=>{
 await start(page);await page.getByRole('button',{name:'Top-down',exact:true}).click();const b=await ball(page);await page.mouse.move(b.x,b.y);await page.mouse.down();await page.mouse.move(b.x+40,b.y,{steps:4});
 const visibility=async(hidden:boolean)=>page.evaluate(value=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>value});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>value?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'));},hidden);
 await visibility(true);await expect(page.getByRole('heading',{name:'Take your time.',exact:true})).toBeVisible();await page.mouse.up();await visibility(false);await expect(strokes(page)).toHaveText('0');await page.locator('.portal-stage-overlay').getByRole('button',{name:'Resume'}).click();
 await putt(page);await expect(strokes(page)).toHaveText('1');await visibility(true);await expect(page.getByRole('heading',{name:'Take your time.',exact:true})).toBeVisible();await page.waitForTimeout(150);const before=await ball(page);await page.waitForTimeout(350);const after=await ball(page);expect(Math.hypot(after.x-before.x,after.y-before.y)).toBeLessThan(.1);
 await visibility(false);await expect(page.getByRole('heading',{name:'Take your time.',exact:true})).toBeVisible();await page.locator('.portal-stage-overlay').getByRole('button',{name:'Resume'}).click();await clear(page);await expect(strokes(page)).toHaveText('1');await info.attach('visibility-recovery',{body:JSON.stringify({fault:'document visibility properties + visibilitychange event',frozenDistance:Math.hypot(after.x-before.x,after.y-before.y),strokes:1}),contentType:'application/json'});
});

test('mid-putt context loss retains the moving simulation and completes in Canvas',async({page},info)=>{
 await start(page);await expect(scene(page)).toHaveAttribute('data-renderer','webgl');await putt(page);await expect(strokes(page)).toHaveText('1');const old=await scene(page).locator('canvas').elementHandle();expect(old).toBeTruthy();await old!.evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await expect(scene(page)).toHaveAttribute('data-renderer','canvas');expect(await old!.evaluate(canvas=>canvas.isConnected)).toBe(false);await clear(page);await expect(strokes(page)).toHaveText('1');expect((await save(page)).scores).toEqual({'hello-cup':{version:2,best:1}});await noSurfaces(page);await info.attach('portal-context-loss-clear',{body:await page.screenshot(),contentType:'image/png'});
});

test('trusted pointer shots clear the first two greens after top-down camera change',async({page},info)=>{
 await page.setViewportSize({width:907,height:510});await start(page);await page.getByRole('button',{name:'Top-down',exact:true}).click();await expect(page.getByRole('button',{name:'Top-down',exact:true})).toHaveAttribute('aria-pressed','true');await page.waitForTimeout(100);
 await drag(page,page,0,-412);await clear(page);await page.getByRole('button',{name:'Next green',exact:true}).click();await ready(page,'Bank on It');await drag(page,page,0,-412);await expect(strokes(page)).toHaveText('1');await expect(aim(page)).toBeEnabled();await drag(page,page,369,-2);await clear(page);await expect(strokes(page)).toHaveText('2');expect((await save(page)).scores).toEqual({'hello-cup':{version:2,best:1},'bank-on-it':{version:2,best:2}});await info.attach('pointer-two-greens',{body:await page.screenshot(),contentType:'image/png'});
});

test.describe('touch input',()=>{
 test.use({hasTouch:true,viewport:{width:800,height:450}});
 test('touch numeric controls reject empty and invalid values then submit one real clear',async({page},info)=>{
  await page.goto(ENTRY);await page.getByRole('button',{name:'Play now',exact:true}).tap();await ready(page);
  await aim(page).tap();const angle=page.getByLabel('Angle (degrees)',{exact:true}),power=page.getByLabel('Power (%)',{exact:true}),shoot=page.getByRole('button',{name:'Shoot',exact:true});
  await angle.tap();await angle.fill('');await expect(shoot).toBeDisabled();
  await angle.fill('-90');await power.tap();await power.fill('');await expect(shoot).toBeDisabled();
  await power.fill('101');await expect(shoot).toBeDisabled();await expect(strokes(page)).toHaveText('0');
  await power.fill('41.2');await expect(shoot).toBeEnabled();await shoot.tap();await clear(page);await expect(strokes(page)).toHaveText('1');
  expect((await save(page)).scores).toEqual({'hello-cup':{version:2,best:1}});
  await info.attach('touch-numeric-clear',{body:await page.screenshot(),contentType:'image/png'});
 });
 test('trusted Chromium touch clears the first two greens without page scrolling',async({page},info)=>{
  test.skip(info.project.name!=='chromium','Trusted touch-move dispatch is Chromium CDP, not physical-device evidence.');await start(page);await page.getByRole('button',{name:'Top-down',exact:true}).tap();await page.waitForTimeout(100);const scroll=await page.evaluate(()=>({x:scrollX,y:scrollY}));await drag(page,page,0,-412,true);await clear(page);await page.getByRole('button',{name:'Next green',exact:true}).tap();await ready(page,'Bank on It');await drag(page,page,0,-412,true);await expect(strokes(page)).toHaveText('1');await expect(aim(page)).toBeEnabled();await drag(page,page,369,-2,true);await clear(page);await expect(strokes(page)).toHaveText('2');expect(await page.evaluate(()=>({x:scrollX,y:scrollY}))).toEqual(scroll);await info.attach('touch-two-greens',{body:await page.screenshot(),contentType:'image/png'});
 });
});

test('DPR1 iframe matrix keeps all controls inside the game and a real drag never scrolls its parent',async({page,baseURL},info)=>{
 test.setTimeout(120000);const sizes=[[907,510],[1216,684],[1077,606],[821,462],[1366,768],[1920,1080],[1536,864],[1280,720],[800,450],[1080,607]];
 // The preview host's Lax access cookie is not part of the ZIP. Make only that
 // disposable test-context cookie available to a cross-site iframe; never
 // alter website identity cookies, the saved fixture, or deployment settings.
 const bypass=(await page.context().cookies(baseURL!)).filter(c=>c.name==='_vercel_jwt');
 if(bypass.length)await page.context().addCookies(bypass.map(c=>({...c,sameSite:'None' as const,secure:true})));
 const child=new URL(ENTRY,baseURL).href;await page.route('https://portal-acceptance.invalid/host',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><style>body{margin:0}iframe{border:0;display:block}</style><iframe title="Practice game" src="${child}" width="907" height="510" allow="autoplay; fullscreen"></iframe><div style="height:500px"></div>`}));await page.goto('https://portal-acceptance.invalid/host');await expect.poll(()=>page.frames().some(f=>f.url().startsWith(child))).toBe(true);const frame=page.frames().find(f=>f.url().startsWith(child));expect(frame).toBeTruthy();await frame!.getByRole('button',{name:'Play now',exact:true}).click();await ready(frame!);
 const measurements=[];
 for(const [width,height] of sizes){await page.setViewportSize({width:width+20,height:height+20});await page.locator('iframe').evaluate((el,size)=>{const frame=el as HTMLIFrameElement;frame.width=String(size[0]);frame.height=String(size[1]);},[width,height]);await expect.poll(()=>frame!.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio])).toEqual([width,height,1]);await expect.poll(()=>frame!.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight)).toBe(true);
  const bounds=await frame!.locator('.portal-play-tools button').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {text:node.textContent,x:r.x,y:r.y,right:r.right,bottom:r.bottom};}));for(const b of bounds){expect(b.x).toBeGreaterThanOrEqual(0);expect(b.y).toBeGreaterThanOrEqual(0);expect(b.right).toBeLessThanOrEqual(width+1);expect(b.bottom).toBeLessThanOrEqual(height+1);}measurements.push({width,height,bounds});
  if(width===821||width===1920)await info.attach(`iframe-${width}x${height}`,{body:await page.screenshot(),contentType:'image/png'});
 }
 await frame!.getByRole('button',{name:'Top-down',exact:true}).click();await page.waitForTimeout(100);const parentScroll=await page.evaluate(()=>({x:scrollX,y:scrollY}));await drag(page,frame!,0,-412);await clear(frame!);expect(await page.evaluate(()=>({x:scrollX,y:scrollY}))).toEqual(parentScroll);await info.attach('iframe-size-measurements',{body:JSON.stringify({parent:'synthetic cross-origin HTML host, not a publisher preview',measurements},null,2),contentType:'application/json'});
});

test('recorded cold-cache Chromium first-putt timing under 10Mbps, 80ms latency and 4x CPU slowdown',async({page},info)=>{
 test.skip(info.project.name!=='chromium','Network and CPU emulation are Chromium CDP measurements.');test.setTimeout(90000);const cdp=await page.context().newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:10_000_000/8,uploadThroughput:2_000_000/8});await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const failures:string[]=[];page.on('requestfailed',r=>failures.push(new URL(r.url()).pathname));await page.goto(ENTRY);const welcomeMs=await page.evaluate(()=>performance.now());await page.getByRole('button',{name:'Play now',exact:true}).click();await ready(page);const responsiveMs=await page.evaluate(()=>performance.now());await putt(page);await expect(strokes(page)).toHaveText('1');const firstPuttMs=await page.evaluate(()=>performance.now());await clear(page);
 const resources=await page.evaluate(()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].map(e=>{const r=e as PerformanceResourceTiming;return {path:new URL(r.name).pathname,duration:r.duration,transferSize:r.transferSize,encodedBodySize:r.encodedBodySize,decodedBodySize:r.decodedBodySize};}));expect(errors).toEqual([]);expect(failures).toEqual([]);expect(resources.reduce((sum,r)=>sum+r.transferSize,0)).toBeGreaterThan(100000);await info.attach('cold-cache-performance',{body:JSON.stringify({browser:await page.context().browser()!.version(),viewport:page.viewportSize(),conditions:{downloadMbps:10,uploadMbps:2,latencyMs:80,cpuSlowdown:4,cacheDisabled:true},welcomeMs,responsiveMs,firstPuttMs,resources,totalTransferBytes:resources.reduce((sum,r)=>sum+r.transferSize,0),errors,failures},null,2),contentType:'application/json'});await cdp.detach();
});
